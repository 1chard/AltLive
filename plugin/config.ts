import { PluginNative } from "@utils/types";
export const native = VencordNative.pluginHelpers.AltLive as PluginNative<typeof import("./native")>;

export const chatSupported=true;
