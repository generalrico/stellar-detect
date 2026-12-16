import markup from "../ui/index.html?raw";
export const dynamic = "force-dynamic";
export function GET() {
  return new Response(markup, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" } });
}
