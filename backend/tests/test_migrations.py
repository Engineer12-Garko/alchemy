"""Alembic upgrades must succeed on SQLite and PostgreSQL, including legacy course_id values."""

from __future__ import annotations

import os
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text

BACKEND_ROOT = Path(__file__).resolve().parents[1]
POSTGRES_URL = os.environ.get(
    "ALCHEMY_POSTGRES_TEST_URL",
    "postgresql+psycopg://alchemy:alchemy@127.0.0.1:5432/alchemy_test",
)


def _alembic_config(url: str) -> Config:
    config = Config()
    config.set_main_option("script_location", str(BACKEND_ROOT / "alembic"))
    config.set_main_option("sqlalchemy.url", url.replace("%", "%%"))
    return config


def _upgrade(url: str, revision: str = "head") -> None:
    previous = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = url
    try:
        from app.core.config import get_settings

        get_settings.cache_clear()
        command.upgrade(_alembic_config(url), revision)
    finally:
        if previous is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = previous
        from app.core.config import get_settings

        get_settings.cache_clear()


def _seed_legacy_mastery(url: str) -> None:
    engine = create_engine(url)
    dialect = engine.dialect.name
    now_sql = "CURRENT_TIMESTAMP" if dialect == "sqlite" else "NOW()"
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO users (id, email, hashed_password, full_name) "
                "VALUES ('legacy-user', 'legacy@example.com', 'x', 'Legacy')"
            )
        )
        conn.execute(
            text(
                "INSERT INTO courses (id, owner_id, code, name, subject, created_at) "
                f"VALUES (1, 'legacy-user', 'MATH', 'Calculus', 'Mathematics', {now_sql})"
            )
        )
        conn.execute(
            text(
                """
                INSERT INTO user_mastery
                (id, user_id, course_id, concept_id, concept_name, mastery_score, stability, difficulty, lapses, reps, status)
                VALUES
                ('m-numeric', 'legacy-user', '1', 'chain', 'Chain', 0.4, 1, 5, 0, 1, 'learning'),
                ('m-empty', 'legacy-user', '', 'empty', 'Empty', 0.2, 1, 5, 0, 1, 'learning'),
                ('m-legacy', 'legacy-user', 'unscoped', 'legacy', 'Legacy', 0.2, 1, 5, 0, 1, 'learning'),
                ('m-missing-course', 'legacy-user', '999', 'orphan', 'Orphan', 0.3, 1, 5, 0, 1, 'learning')
                """
            )
        )
        conn.execute(
            text(
                """
                INSERT INTO misconception_logs
                (id, user_id, course_id, concept_id, misconception_tag, title, description, severity, status, occurrences)
                VALUES
                ('c-numeric', 'legacy-user', '1', 'chain', 'branch', 'Branch', 'desc', 'high', 'open', 1),
                ('c-empty', 'legacy-user', '', 'empty', 'blank', 'Blank', 'desc', 'low', 'open', 1)
                """
            )
        )
    engine.dispose()


def _assert_integer_course_keys(url: str) -> None:
    engine = create_engine(url)
    inspector = inspect(engine)
    mastery_type = str(inspector.get_columns("user_mastery")[1]["type"]).upper()
    columns = {column["name"]: column for column in inspector.get_columns("user_mastery")}
    misconception_columns = {column["name"]: column for column in inspector.get_columns("misconception_logs")}
    assert "INT" in str(columns["course_id"]["type"]).upper()
    assert columns["course_id"]["nullable"] is True
    assert "INT" in str(misconception_columns["course_id"]["type"]).upper()
    with engine.connect() as conn:
        rows = {
            row.id: row.course_id
            for row in conn.execute(text("SELECT id, course_id FROM user_mastery")).fetchall()
        }
        misconceptions = {
            row.id: row.course_id
            for row in conn.execute(text("SELECT id, course_id FROM misconception_logs")).fetchall()
        }
    engine.dispose()
    assert rows["m-numeric"] == 1
    assert rows["m-empty"] is None
    assert rows["m-legacy"] is None
    assert rows["m-missing-course"] is None
    assert misconceptions["c-numeric"] == 1
    assert misconceptions["c-empty"] is None
    assert mastery_type  # keep inspector usage honest if column order changes


def test_sqlite_fresh_upgrade_reaches_head(tmp_path):
    db_path = tmp_path / "fresh.db"
    url = f"sqlite:///{db_path}"
    _upgrade(url, "head")
    engine = create_engine(url)
    inspector = inspect(engine)
    assert "alembic_version" in inspector.get_table_names()
    with engine.connect() as conn:
        version = conn.execute(text("SELECT version_num FROM alembic_version")).scalar()
    engine.dispose()
    assert version


def test_sqlite_legacy_varchar_course_ids_upgrade(tmp_path):
    db_path = tmp_path / "legacy.db"
    url = f"sqlite:///{db_path}"
    _upgrade(url, "c31a7d8e4b12")
    _seed_legacy_mastery(url)
    _upgrade(url, "head")
    _assert_integer_course_keys(url)


def _postgres_available() -> bool:
    try:
        engine = create_engine(POSTGRES_URL)
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        engine.dispose()
        return True
    except Exception:
        return False


@pytest.mark.skipif(not _postgres_available(), reason="PostgreSQL test database is unavailable")
def test_postgres_legacy_varchar_course_ids_upgrade():
    admin = create_engine(POSTGRES_URL.rsplit("/", 1)[0] + "/postgres", isolation_level="AUTOCOMMIT")
    db_name = f"alchemy_mig_{uuid4().hex[:10]}"
    with admin.connect() as conn:
        conn.execute(text(f"CREATE DATABASE {db_name}"))
    admin.dispose()
    url = POSTGRES_URL.rsplit("/", 1)[0] + f"/{db_name}"
    try:
        _upgrade(url, "c31a7d8e4b12")
        _seed_legacy_mastery(url)
        _upgrade(url, "head")
        _assert_integer_course_keys(url)
    finally:
        admin = create_engine(POSTGRES_URL.rsplit("/", 1)[0] + "/postgres", isolation_level="AUTOCOMMIT")
        with admin.connect() as conn:
            conn.execute(text(f"DROP DATABASE IF EXISTS {db_name} WITH (FORCE)"))
        admin.dispose()


@pytest.mark.skipif(not _postgres_available(), reason="PostgreSQL test database is unavailable")
def test_postgres_numeric_varchar_course_ids_upgrade():
    admin = create_engine(POSTGRES_URL.rsplit("/", 1)[0] + "/postgres", isolation_level="AUTOCOMMIT")
    db_name = f"alchemy_num_{uuid4().hex[:10]}"
    with admin.connect() as conn:
        conn.execute(text(f"CREATE DATABASE {db_name}"))
    admin.dispose()
    url = POSTGRES_URL.rsplit("/", 1)[0] + f"/{db_name}"
    try:
        _upgrade(url, "c31a7d8e4b12")
        engine = create_engine(url)
        with engine.begin() as conn:
            conn.execute(text("INSERT INTO users (id, email, hashed_password, full_name) VALUES ('u1','n@example.com','x','N')"))
            conn.execute(text("INSERT INTO courses (id, owner_id, code, name, subject, created_at) VALUES (1,'u1','MATH','Calc','Mathematics', NOW())"))
            conn.execute(
                text(
                    """
                    INSERT INTO user_mastery
                    (id, user_id, course_id, concept_id, concept_name, mastery_score, stability, difficulty, lapses, reps, status)
                    VALUES ('m1','u1','1','chain','Chain',0.4,1,5,0,1,'learning')
                    """
                )
            )
            conn.execute(
                text(
                    """
                    INSERT INTO misconception_logs
                    (id, user_id, course_id, concept_id, misconception_tag, title, description, severity, status, occurrences)
                    VALUES ('c1','u1','1','chain','branch','Branch','desc','high','open',1)
                    """
                )
            )
        engine.dispose()
        _upgrade(url, "head")
        engine = create_engine(url)
        with engine.connect() as conn:
            course_id = conn.execute(text("SELECT course_id FROM user_mastery WHERE id = 'm1'")).scalar()
        engine.dispose()
        assert course_id == 1
    finally:
        admin = create_engine(POSTGRES_URL.rsplit("/", 1)[0] + "/postgres", isolation_level="AUTOCOMMIT")
        with admin.connect() as conn:
            conn.execute(text(f"DROP DATABASE IF EXISTS {db_name} WITH (FORCE)"))
        admin.dispose()
