// ToolPkg main entry: this bundle only ships tool subpackages, no UI module or lifecycle hooks.
function registerToolPkg() {
    return true;
}

exports.registerToolPkg = registerToolPkg;