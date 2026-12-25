from fastapi import APIRouter, HTTPException

router = APIRouter(prefix="/api/v2/diagnosis", tags=["Diagnostic Gaps API"])


@router.post("/analyze")
def analyze_gaps():
    raise HTTPException(
        status_code=410,
        detail={
            "message": "The legacy diagnostic endpoint has been retired.",
            "replacement": "/api/diagnosis",
        },
    )
