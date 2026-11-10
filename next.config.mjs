import path from "path"
import { fileURLToPath } from "url"
import { withPayload } from "@payloadcms/next/withPayload"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
    localPatterns: [
      {
        pathname: "/api/media/file/**",
      },
    ],
  },
  // Render de PDFs del lado del servidor (lib/pdf/render.ts): binarios nativos
  // y workers que no deben pasar por el bundler.
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas"],
  // pdf.js carga fuentes estándar y cmaps desde disco en runtime.
  outputFileTracingIncludes: {
    "/api/aula/pdf/**": ["./node_modules/pdfjs-dist/standard_fonts/**", "./node_modules/pdfjs-dist/cmaps/**"],
    "/admin/**": ["./node_modules/pdfjs-dist/standard_fonts/**", "./node_modules/pdfjs-dist/cmaps/**"],
    "/api/**": ["./node_modules/pdfjs-dist/standard_fonts/**", "./node_modules/pdfjs-dist/cmaps/**"],
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      ".cjs": [".cts", ".cjs"],
      ".js": [".ts", ".tsx", ".js", ".jsx"],
      ".mjs": [".mts", ".mjs"],
    }
    return webpackConfig
  },
  turbopack: {
    root: path.resolve(__dirname),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
