import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

/** The picture people see when a link to the site is shared: a real route on the map. */
export const alt = "PaceCasso: a heart-shaped running route through Manhattan";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const inPublic = (file: string) => readFile(path.join(process.cwd(), "public", file));
const png = async (file: string) => `data:image/png;base64,${(await inPublic(file)).toString("base64")}`;

export default async function OpenGraphImage() {
  const [map, logo, oswald] = await Promise.all([
    png("curated/catalog-heart-hero.png"),
    png("pacelogo.png"),
    inPublic("fonts/Oswald-Bold.ttf"),
  ]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", backgroundColor: "#ffffff", fontFamily: "Oswald" }}>
        <div
          style={{
            width: 560,
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            paddingLeft: 56,
            borderRight: "10px solid #ffb800",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logo} alt="" width={210} height={210} style={{ marginLeft: -12 }} />
          <div style={{ display: "flex", flexDirection: "column", marginTop: 14, fontSize: 78, lineHeight: 1.08, textTransform: "uppercase" }}>
            <span style={{ color: "#0d0d0d" }}>Your city is</span>
            <span style={{ color: "#1d6fd8" }}>your canvas</span>
          </div>
          <div style={{ marginTop: 20, fontSize: 30, color: "#555555" }}>Turn a picture into a run.</div>
        </div>
        <div style={{ position: "relative", width: 640, height: "100%", display: "flex", overflow: "hidden" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={map} alt="" width={680} height={680} style={{ position: "absolute", left: -20, top: -25 }} />
          <div style={{ position: "absolute", right: 0, bottom: 0, padding: "3px 10px", fontSize: 15, color: "#555555", backgroundColor: "rgba(255,255,255,0.85)" }}>
            © OpenStreetMap · © CARTO
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Oswald", data: oswald, weight: 700, style: "normal" }] },
  );
}
