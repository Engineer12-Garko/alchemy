from fastapi import APIRouter, HTTPException

router = APIRouter(prefix="/api/v2/modules", tags=["Method Modules & Enforcement"])


@router.post("/{session_id}/solution")
def request_solution(session_id: str):
    raise HTTPException(
        status_code=410,
        detail={
            "message": "The legacy in-memory method-module endpoint has been retired.",
            "replacement": "/api/method-modules",
        },
    )


@router.post("/{session_id}/objection")
def request_objection(session_id: str):
    raise HTTPException(
        status_code=410,
        detail={
            "message": "The legacy in-memory method-module endpoint has been retired.",
            "replacement": "/api/method-modules",
        },
    )
