import { fromBlob, type GeoTIFFImage } from "geotiff";
import { makeStrip, type StripJob, type StripContext } from "@/lib/strip";

let image: GeoTIFFImage;
let context: StripContext;

self.onmessage = async ({ data }: MessageEvent<StripJob>) => {
  try {
    if (data.init) {
      context = data.init.context;
      image = await (await fromBlob(data.init.file)).getImage();
    }
    self.postMessage(await makeStrip(image, context, data.row, data.count));
  } catch {
    // Let the original worker retry this strip and report any file errors.
    self.postMessage(null);
  }
};
