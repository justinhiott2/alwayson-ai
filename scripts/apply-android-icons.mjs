import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const source = path.join(root, "assets", "icon-only.png");
const res = path.join(root, "android", "app", "src", "main", "res");
const sizes = { "mdpi":48, "hdpi":72, "xhdpi":96, "xxhdpi":144, "xxxhdpi":192 };
for (const [density, size] of Object.entries(sizes)) {
  const dir = path.join(res, "mipmap-" + density);
  fs.mkdirSync(dir, { recursive: true });
  const png = await sharp(source).resize(size, size).png().toBuffer();
  fs.writeFileSync(path.join(dir, "ic_launcher.png"), png);
  fs.writeFileSync(path.join(dir, "ic_launcher_round.png"), png);
}
const anydpi = path.join(res, "mipmap-anydpi-v26");
fs.mkdirSync(anydpi, { recursive: true });
fs.writeFileSync(path.join(anydpi, "ic_launcher.xml"), '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/ic_launcher_background"/><foreground android:drawable="@mipmap/ic_launcher_foreground"/></adaptive-icon>');
fs.writeFileSync(path.join(anydpi, "ic_launcher_round.xml"), '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/ic_launcher_background"/><foreground android:drawable="@mipmap/ic_launcher_foreground"/></adaptive-icon>');
const drawable = path.join(res, "drawable");
fs.mkdirSync(drawable, { recursive: true });
fs.copyFileSync(source, path.join(res, "mipmap-xxxhdpi", "ic_launcher_foreground.png"));
fs.copyFileSync(source, path.join(res, "mipmap-xxxhdpi", "ic_launcher_round_foreground.png"));
const values = path.join(res, "values");
fs.mkdirSync(values, { recursive: true });
fs.writeFileSync(path.join(values, "ic_launcher_background.xml"), '<resources><color name="ic_launcher_background">#0b1220</color></resources>');
console.log("Applied Money Hunter launcher icons.");
