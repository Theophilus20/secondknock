import type { MetadataRoute } from "next";

/** Lets a technician keep Secondknock on a phone's home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Secondknock",
    short_name: "Secondknock",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [192, 512].flatMap((n) => (["any", "maskable"] as const).map((purpose) => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose }))),
  };
}
