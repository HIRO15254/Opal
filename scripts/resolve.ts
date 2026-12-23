// Loaded before a script (package.json): the app's modules import each other without an extension,
// as its bundler allows and Node does not.
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (specifier.startsWith(".")) {
        return next(`${specifier}.ts`, context);
      }
      throw error;
    }
  },
});
