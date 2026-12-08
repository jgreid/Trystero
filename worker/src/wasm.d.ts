// wrangler compiles an imported `.wasm` file at deploy time and hands the
// Worker the module (the only way a Worker may run WebAssembly).
declare module '*.wasm' {
  const module: WebAssembly.Module;
  export default module;
}
