import { test, expect } from "@playwright/test";

test("app PNGs match the SVG with smooth rounded transparent edges", async ({
  page,
  request,
}) => {
  await page.goto("/");
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  await expect(
    page.locator('link[rel="icon"][type="image/svg+xml"]'),
  ).toHaveAttribute("href", "./icon.svg");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    "./icon-192.png",
  );
  for (const size of [192, 512]) {
    const quality = await page.evaluate(async (size) => {
      const pixels = async (url: string) => {
        const img = new Image();
        img.src = url;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = c.height = size;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(img, 0, 0, size, size);
        return {
          width: img.naturalWidth,
          height: img.naturalHeight,
          data: ctx.getImageData(0, 0, size, size).data,
        };
      };
      const png = await pixels(`./icon-${size}.png`),
        svg = await pixels("./icon.svg");
      let partialAlpha = 0,
        error = 0;
      for (let i = 0; i < png.data.length; i += 4) {
        if (png.data[i + 3] > 0 && png.data[i + 3] < 255) partialAlpha++;
        // Compare premultiplied colors so arbitrary RGB in transparent pixels is ignored.
        for (let k = 0; k < 3; k++)
          error += Math.abs(
            (png.data[i + k] * png.data[i + 3]) / 255 -
              (svg.data[i + k] * svg.data[i + 3]) / 255,
          );
        error += Math.abs(png.data[i + 3] - svg.data[i + 3]);
      }
      return {
        width: png.width,
        height: png.height,
        partialAlpha,
        corners: [
          3,
          (size - 1) * 4 + 3,
          (size - 1) * size * 4 + 3,
          png.data.length - 1,
        ].map((i) => png.data[i]),
        meanDifference: error / png.data.length,
        center: [
          ...png.data.slice(
            (Math.floor(size / 2) * size + Math.floor(size / 2)) * 4,
            (Math.floor(size / 2) * size + Math.floor(size / 2)) * 4 + 4,
          ),
        ],
      };
    }, size);
    expect(quality.width).toBe(size);
    expect(quality.height).toBe(size);
    expect(quality.corners).toEqual([0, 0, 0, 0]);
    expect(quality.partialAlpha).toBeGreaterThan(size);
    expect(quality.meanDifference).toBeLessThan(1.5);
    expect(quality.center).toEqual([208, 223, 171, 255]);
  }
  expect(
    manifest.icons.map((icon: { purpose: string }) => icon.purpose),
  ).toEqual(["any", "any"]);
});

test("settings sliders retain the fullscreen button size, theme and keyboard access", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#settings-open")).toBeEnabled();
  await page.locator("#settings-open").focus();
  const geometry = await page.evaluate(() =>
    ["#settings-open", "#fullscreen"].map((id) => {
      const button = document.querySelector(id)!,
        svg = button.querySelector("svg")!;
      const box = button.getBoundingClientRect(),
        icon = svg.getBoundingClientRect(),
        style = getComputedStyle(svg);
      return {
        width: box.width,
        height: box.height,
        iconWidth: icon.width,
        iconHeight: icon.height,
        strokeWidth: style.strokeWidth,
        stroke: style.stroke,
        outline: getComputedStyle(button).outlineStyle,
      };
    }),
  );
  expect(geometry[0]).toEqual({ ...geometry[1], outline: "solid" });
  await page.keyboard.press("s");
  await expect(page.locator("#settings")).toBeVisible();
  await page.getByLabel("화면 테마").selectOption("light");
  await page.getByRole("button", { name: "설정 저장" }).click();
  const colors = await page.evaluate(() =>
    ["#settings-open svg", "#fullscreen svg"].map(
      (id) => getComputedStyle(document.querySelector(id)!).stroke,
    ),
  );
  expect(colors[0]).toBe(colors[1]);
  expect(colors[0]).not.toBe(geometry[0].stroke);
  await page.locator("#settings-open").click();
  await expect(page.locator("#settings")).toBeVisible();
});
