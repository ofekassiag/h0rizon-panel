export const isGzLog = (name: string) => /\.(log|txt)\.gz$/i.test(name);
export const gunzipSupported = () => typeof DecompressionStream !== 'undefined';
