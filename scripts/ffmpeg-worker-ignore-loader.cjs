module.exports = function ffmpegWorkerIgnoreLoader(source) {
  const webpackIgnore = "/* webpackIgnore: true */";
  const viteIgnore = "/* @vite-ignore */";
  if (source.includes(webpackIgnore)) return source;
  if (!source.includes(viteIgnore)) {
    throw new Error("@ffmpeg/ffmpeg worker no longer contains its expected dynamic-import marker.");
  }
  return source.replace(viteIgnore, `${webpackIgnore} ${viteIgnore}`);
};
