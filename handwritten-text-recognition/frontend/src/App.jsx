import { useMemo, useState } from 'react'

const API_BASE = import.meta.env.DEV ? '/api' : 'http://127.0.0.1:5000'

function App() {
  const [file, setFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [dragActive, setDragActive] = useState(false)

  const acceptedTypes = useMemo(() => ['image/jpeg', 'image/jpg', 'image/png'], [])

  const handleFileSelection = async (selectedFile) => {
    if (!selectedFile) return

    if (!acceptedTypes.includes(selectedFile.type)) {
      setError('Please upload a valid JPG, JPEG, or PNG image.')
      return
    }

    setError('')
    setFile(selectedFile)
    setPreviewUrl(URL.createObjectURL(selectedFile))
    setText('')

    setLoading(true)

    try {
      const uploadForm = new FormData()
      uploadForm.append('file', selectedFile)

      const uploadResponse = await fetch(`${API_BASE}/upload`, {
        method: 'POST',
        body: uploadForm,
      })

      const uploadResult = await uploadResponse.json()
      if (!uploadResponse.ok) {
        throw new Error(uploadResult.error || 'Image upload failed.')
      }

      const extractResponse = await fetch(`${API_BASE}/extract-text`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: uploadResult.filename }),
      })

      const extractResult = await extractResponse.json()
      if (!extractResponse.ok) {
        throw new Error(extractResult.error || 'Text extraction failed.')
      }

      setText(extractResult.text)
    } catch (err) {
      setError(err.message || 'Something went wrong during OCR.')
    } finally {
      setLoading(false)
    }
  }

  const handleDrop = (event) => {
    event.preventDefault()
    setDragActive(false)
    const droppedFile = event.dataTransfer.files?.[0]
    handleFileSelection(droppedFile)
  }

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(text)
    } catch (err) {
      setError('Clipboard access failed. You can still copy text manually.')
    }
  }

  const downloadDocument = async (format) => {
    if (!text) {
      setError('Please extract text before downloading.')
      return
    }

    try {
      const response = await fetch(`${API_BASE}/download-${format}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      })

      if (!response.ok) {
        const errorPayload = await response.json()
        throw new Error(errorPayload.error || `Unable to generate ${format.toUpperCase()}`)
      }

      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `handwritten_text.${format === 'word' ? 'docx' : 'pdf'}`
      link.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err.message || 'Download failed.')
    }
  }

  return (
    <div className="min-h-screen text-slate-100">
      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="mb-8 text-center">
          <p className="mb-3 inline-flex rounded-full border border-cyan-400/40 bg-cyan-400/10 px-4 py-1 text-sm text-cyan-200">
            AI-Based Handwritten Text Recognition
          </p>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Convert handwritten notes into editable text</h1>
          <p className="mx-auto mt-3 max-w-2xl text-slate-300">
            Upload an image, let the Flask + EasyOCR backend extract the handwriting, then edit, copy, or export the cleaned output.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
          <section className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5 shadow-2xl shadow-cyan-950/20 backdrop-blur">
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true)
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`flex min-h-[280px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition ${
                dragActive ? 'border-cyan-300 bg-cyan-400/10' : 'border-slate-700 bg-slate-800/60'
              }`}
            >
              <input
                type="file"
                accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                className="hidden"
                onChange={(e) => handleFileSelection(e.target.files?.[0])}
              />
              <div className="mb-4 rounded-full bg-cyan-400/10 p-3 text-cyan-200">📷</div>
              <p className="text-lg font-semibold">Drag & drop an image here</p>
              <p className="mt-2 text-sm text-slate-400">or click to choose a JPG, JPEG, or PNG file</p>
            </label>

            {previewUrl && (
              <div className="mt-5 overflow-hidden rounded-2xl border border-slate-700">
                <img src={previewUrl} alt="Uploaded preview" className="max-h-72 w-full object-contain bg-slate-950" />
              </div>
            )}

            {loading && (
              <div className="mt-5 flex items-center justify-center gap-3 rounded-2xl bg-slate-800 px-4 py-3 text-sm text-cyan-100">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-cyan-300 border-t-transparent"></span>
                Processing image with OCR...
              </div>
            )}

            {error && (
              <div className="mt-5 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
                {error}
              </div>
            )}
          </section>

          <section className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5 shadow-2xl shadow-cyan-950/20">
            <div className="mb-4 flex flex-wrap gap-3">
              <button
                onClick={copyToClipboard}
                className="rounded-xl bg-cyan-500 px-4 py-2 font-medium text-slate-950 transition hover:bg-cyan-400"
              >
                Copy to Clipboard
              </button>
              <button
                onClick={() => downloadDocument('word')}
                className="rounded-xl bg-emerald-500 px-4 py-2 font-medium text-slate-950 transition hover:bg-emerald-400"
              >
                Download Word
              </button>
              <button
                onClick={() => downloadDocument('pdf')}
                className="rounded-xl bg-violet-500 px-4 py-2 font-medium text-slate-950 transition hover:bg-violet-400"
              >
                Download PDF
              </button>
            </div>

            <label className="mb-2 block text-sm font-medium text-slate-300">Editable extracted text</label>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={18}
              placeholder="Your extracted handwritten text will appear here..."
              className="w-full rounded-2xl border border-slate-700 bg-slate-950 p-4 text-slate-100 outline-none transition focus:border-cyan-400"
            />
          </section>
        </div>
      </div>
    </div>
  )
}

export default App
