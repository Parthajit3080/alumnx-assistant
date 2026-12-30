import type { NextConfig } from 'next'
const config: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ['pdfjs-dist','mammoth','word-extractor','@google/genai','@modelcontextprotocol/sdk'],
  outputFileTracingIncludes: { '/api/chat': ['./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs'] }
}
export default config
