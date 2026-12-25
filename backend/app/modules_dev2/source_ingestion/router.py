from fastapi import APIRouter, HTTPException

router = APIRouter(prefix="/api/v2/ingestion", tags=["Source Ingestion"])


@router.post("/process")
def ingest_course_material():
    raise HTTPException(
        status_code=410,
        detail={
            "message": "The legacy ingestion endpoint has been retired.",
            "replacement": "/api/materials",
        },
    )
