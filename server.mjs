import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { createServer } from "node:http";

const rootDir = process.cwd();
const defaultPort = 8000;
const portIndex = process.argv.indexOf("--port");
const port =
  portIndex >= 0 && process.argv[portIndex + 1]
    ? Number.parseInt(process.argv[portIndex + 1], 10)
    : defaultPort;

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};

function send(response, statusCode, body, contentType = "text/plain; charset=utf-8") {
  response.writeHead(statusCode, {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
  });
  response.end(body);
}

function resolvePath(urlPath) {
  const cleanPath = decodeURIComponent(urlPath.split("?")[0]);
  const relativePath = cleanPath === "/" ? "/index.html" : cleanPath;
  const normalizedPath = normalize(relativePath).replace(/^(\.\.[\\/])+/, "");
  return join(rootDir, normalizedPath);
}

createServer((request, response) => {
  if (!request.url) {
    send(response, 400, "Bad Request");
    return;
  }

  const filePath = resolvePath(request.url);
  if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
    send(response, 404, "Not Found");
    return;
  }

  const stream = createReadStream(filePath);
  stream.on("error", () => {
    send(response, 500, "Internal Server Error");
  });

  response.writeHead(200, {
    "Content-Type": contentTypes[extname(filePath)] || "application/octet-stream",
    "Cache-Control": "no-store",
  });
  stream.pipe(response);
}).listen(port, "127.0.0.1", () => {
  console.log(`Serving ${rootDir} at http://127.0.0.1:${port}`);
});
