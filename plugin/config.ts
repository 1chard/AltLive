import { PluginNative } from "@utils/types";
export const native = VencordNative.pluginHelpers.CanalCast as PluginNative<typeof import("./native")>;
