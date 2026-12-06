/** 版本号只在 package.json / Cargo.toml 维护，构建时注入，避免界面上写死一个过期数字 */
export const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.0.0";
