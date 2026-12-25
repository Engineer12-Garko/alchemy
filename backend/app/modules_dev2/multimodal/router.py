from fastapi import APIRouter, HTTPException

router = APIRouter(prefix="/api/v2/vision", tags=["Multimodal Vision Engine"])


@router.post("/analyze")
def analyze_student_diagram():
    raise HTTPException(
        status_code=410,
        detail={
            "message": "The legacy vision endpoint has been retired.",
            "replacement": "/api/multimodal/ocr",
        },
    )
