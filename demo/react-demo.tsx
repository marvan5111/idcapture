import { createRoot } from 'react-dom/client'
import { IdCapture } from '../src/react'

declare global { interface Window { __captured?: { size: number; type: string } } }
createRoot(document.getElementById('root')!).render(
  <IdCapture mode="id" manualAfterMs={3000} onCapture={(r) => { window.__captured = { size: r.blob.size, type: r.blob.type } }} />,
)
