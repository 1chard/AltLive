import { PluginNative } from "@utils/types";
export const native = VencordNative.pluginHelpers.VdoNinja as PluginNative<typeof import("./native")>;
