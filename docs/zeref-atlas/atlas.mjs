import p0 from "./part00.mjs";
import p1 from "./part01.mjs";
import p2 from "./part02.mjs";
import p3 from "./part03.mjs";
import p4 from "./part04.mjs";
import p5 from "./part05.mjs";
import p6 from "./part06.mjs";
export const atlasMeta = {"source_sha256": "2c944933278b4000b930a9239c7ffdef08dae16f7c4f615542ca4dece8fd3be2", "source_dimensions": [1536, 2288], "encoded_sha256": "a337dd727c463acd5b829bf20645916e5a163ef7675e7fe21c1f166e73fe0abf", "encoded_dimensions": [1024, 1529], "encoded_bytes": 551370, "cell": [128, 139], "columns": 8, "rows": 11, "source_frames": 73, "look_directions": 16, "format": "WebP, quality88 mobile derivative, original provided atlas preserved", "parts": 7};
export function atlasBlob(){const b=atob([p0,p1,p2,p3,p4,p5,p6].join(""));return new Blob([Uint8Array.from(b,c=>c.charCodeAt(0))],{type:"image/webp"});}
