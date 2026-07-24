import os
import uuid
import tempfile
from datetime import datetime
from pathlib import Path

import cv2
import easyocr
import numpy as np
from flask import Flask, jsonify, request, send_file
from flask_cors import CORS
from docx import Document
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas
from PIL import Image, ImageOps

BASE_DIR = Path(__file__).resolve().parent
UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)

app = Flask(__name__)
CORS(app)
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024

reader = easyocr.Reader(["en"], gpu=False)

ALLOWED_EXTENSIONS = {"jpg", "jpeg", "png"}


def allowed_file(filename: str) -> bool:
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS


def cleanup_old_files() -> None:
    """Remove temporary files from earlier runs to keep the upload folder clean."""
    for file in UPLOAD_DIR.glob("*"):
        try:
            file.unlink()
        except OSError:
            pass


cleanup_old_files()


def preprocess_image(image_path: Path) -> np.ndarray:
    """Apply OpenCV preprocessing to improve handwritten OCR accuracy."""
    image = cv2.imread(str(image_path))
    if image is None:
        raise ValueError("Unable to read the uploaded image.")

    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    gray = cv2.medianBlur(gray, 3)
    _, thresh = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    corrected = cv2.fastNlMeansDenoising(thresh, None, 10, 7, 21)
    return corrected


def extract_text_from_image(image_path: Path) -> str:
    """Run OCR on the preprocessed image and clean the result into paragraphs."""
    processed = preprocess_image(image_path)
    results = reader.readtext(processed, detail=0, paragraph=True)

    if not results:
        raise ValueError("No handwritten text could be detected in the image.")

    cleaned_lines = []
    for block in results:
        if not block.strip():
            continue
        cleaned_lines.append(block.strip())

    text = "\n\n".join(cleaned_lines)
    return text.strip()


@app.route("/upload", methods=["POST"])
def upload_file():
    """Save an uploaded image to a temporary folder and return its stored filename."""
    if "file" not in request.files:
        return jsonify({"error": "No file was provided in the request."}), 400

    uploaded_file = request.files["file"]
    filename = uploaded_file.filename

    if not filename or not allowed_file(filename):
        return jsonify({"error": "Please upload a JPG, JPEG, or PNG image only."}), 400

    file_id = uuid.uuid4().hex
    extension = Path(filename).suffix.lower()
    saved_path = UPLOAD_DIR / f"{file_id}{extension}"
    uploaded_file.save(saved_path)

    return jsonify({"message": "Image uploaded successfully.", "filename": saved_path.name}), 200


@app.route("/extract-text", methods=["POST"])
def extract_text():
    """Preprocess the uploaded image and return the extracted handwritten text."""
    payload = request.get_json(silent=True) or {}
    filename = payload.get("filename")

    if not filename:
        return jsonify({"error": "A valid uploaded filename is required."}), 400

    image_path = UPLOAD_DIR / filename
    if not image_path.exists():
        return jsonify({"error": "The uploaded image could not be found on the server."}), 404

    try:
        text = extract_text_from_image(image_path)
        return jsonify({"text": text}), 200
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception as exc:
        return jsonify({"error": f"OCR processing failed: {exc}"}), 500
    finally:
        try:
            image_path.unlink(missing_ok=True)
        except OSError:
            pass


@app.route("/download-word", methods=["POST"])
def download_word():
    """Create a .docx document containing the extracted text and return it as a file."""
    payload = request.get_json(silent=True) or {}
    text = payload.get("text", "").strip()

    if not text:
        return jsonify({"error": "No text found to export."}), 400

    doc = Document()
    doc.add_paragraph(text)

    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix=".docx")
    temp_file.close()
    doc.save(temp_file.name)

    return send_file(temp_file.name, as_attachment=True, download_name="handwritten_text.docx")


@app.route("/download-pdf", methods=["POST"])
def download_pdf():
    """Create a PDF document containing the extracted text and return it as a file."""
    payload = request.get_json(silent=True) or {}
    text = payload.get("text", "").strip()

    if not text:
        return jsonify({"error": "No text found to export."}), 400

    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix=".pdf")
    temp_file.close()

    pdf = canvas.Canvas(temp_file.name, pagesize=letter)
    text_object = pdf.beginText(40, 760)
    text_object.setFont("Helvetica", 11)

    for line in text.splitlines():
        text_object.textLine(line[:110])

    pdf.drawText(text_object)
    pdf.save()

    return send_file(temp_file.name, as_attachment=True, download_name="handwritten_text.pdf")


@app.route("/health", methods=["GET"])
def health_check():
    return jsonify({"status": "ok", "timestamp": datetime.utcnow().isoformat()}), 200


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False, use_reloader=False)
