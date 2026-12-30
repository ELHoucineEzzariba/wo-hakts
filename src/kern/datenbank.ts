import initSqlJs from "sql.js";
import wasm from "sql.js/dist/sql-wasm-browser.wasm?url";

/** SQLite als WebAssembly, läuft komplett im Browser. */
export const datenbank = initSqlJs({ locateFile: () => wasm });
