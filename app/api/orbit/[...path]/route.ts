import { env } from "cloudflare:workers";
import { handleOrbit } from "../../../../lib/orbit-api.mjs";
import manifest from "../../../../lib/manifest.json";
import snapshot from "../../../../lib/verified-evidence.json";
import seeds from "../../../../lib/foundry-reserves.json";
import { snapshotLoader } from "../../../../lib/evidence.mjs";
const options = { loader: snapshotLoader(manifest,snapshot), verifiedAt: snapshot.verifiedAt,foundryEnabled:true,seeds };
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return handleOrbit(request, (env as any).DB, manifest, {...options,partnerKey:(env as any).OPENAI_API_KEY,partnerModel:(env as any).OPENAI_PARTNER_MODEL,adminEmail:(env as any).ORBIT_ADMIN_EMAIL,activationHash:(env as any).ORBIT_ADMIN_ACTIVATION_HASH});
}
export async function POST(request: Request) {
  return handleOrbit(request, (env as any).DB, manifest, {...options,partnerKey:(env as any).OPENAI_API_KEY,partnerModel:(env as any).OPENAI_PARTNER_MODEL,adminEmail:(env as any).ORBIT_ADMIN_EMAIL,activationHash:(env as any).ORBIT_ADMIN_ACTIVATION_HASH});
}
