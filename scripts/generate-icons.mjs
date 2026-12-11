// Render the one SVG source with the existing Playwright development dependency.
// Four-times sampling smooths the ring, hands and transparent rounded corners.
import { chromium } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
const source = await readFile(new URL("../public/icon.svg", import.meta.url));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const size of [192, 512]) {
    const png = await page.evaluate(
      async ({ svg, size }) => {
        const image = new Image();
        image.src = `data:image/svg+xml;base64,${svg}`;
        await image.decode();
        const large = document.createElement("canvas");
        large.width = large.height = size * 4;
        large
          .getContext("2d")
          .drawImage(image, 0, 0, large.width, large.height);
        const output = document.createElement("canvas");
        output.width = output.height = size;
        const context = output.getContext("2d");
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";
        context.drawImage(large, 0, 0, size, size);
        return output.toDataURL("image/png").split(",")[1];
      },
      { svg: source.toString("base64"), size },
    );
    await writeFile(
      new URL(`../public/icon-${size}.png`, import.meta.url),
      Buffer.from(png, "base64"),
    );
    console.log(`icon-${size}.png: generated from icon.svg`);
  }
} finally {
  await browser.close();
}
