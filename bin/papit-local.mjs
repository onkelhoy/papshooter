// Copies the local papit builds over the ones from npm, until the releases are online.
// Third-party packages still come from npm, `npm install` itself fails while releases are missing.
// Back to the real packages: rm -rf node_modules && npm install
//
// node bin/papit-local.mjs [--from=../../projects/papit]
import { execFileSync } from "node:child_process";
import { chmod, cp, glob, mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { values } = parseArgs({ options: { from: { type: "string", default: path.join(root, "../../projects/papit") } } });
const from = path.resolve(values.from);
const exists = file => stat(file).then(() => true, () => false);

const modules = path.join(root, "node_modules");
const bins = path.join(modules, ".bin");
await mkdir(bins, { recursive: true });

const thirdParty = {};
for await (const file of glob(["package.json", "packages/**/package.json"], { cwd: root, exclude: name => /(^|\/)(node_modules|lib|asset|views|\.temp)$/.test(name) }))
{
    const { devDependencies, dependencies } = JSON.parse(await readFile(path.join(root, file), "utf8"));
    for (const [name, version] of Object.entries({ ...dependencies, ...devDependencies }))
    {
        if (!name.startsWith("@papit/") && !name.startsWith("@web-shooter/")) thirdParty[name] ??= version;
    }
}

let copied = 0;
const unbuilt = [];
for await (const file of glob("packages/**/package.json", { cwd: from, exclude: name => /(^|\/)(node_modules|lib|asset|views|\.temp)$/.test(name) }))
{
    const folder = path.join(from, path.dirname(file));
    const info = JSON.parse(await readFile(path.join(from, file), "utf8"));
    if (!info.name?.startsWith("@papit/")) continue;
    if (!await exists(path.join(folder, "lib"))) { unbuilt.push(info.name); continue; }

    // the same files npm would publish
    const target = path.join(modules, info.name);
    await rm(target, { recursive: true, force: true });
    await mkdir(target, { recursive: true });
    for (const name of new Set(["package.json", "README.md", "lib", ...info.files ?? []]))
    {
        const source = path.join(folder, name);
        if (await exists(source)) await cp(source, path.join(target, name), { recursive: true });
    }
    for (const [name, version] of Object.entries(info.dependencies ?? {}))
    {
        if (!name.startsWith("@papit/")) thirdParty[name] ??= version;
    }
    for (const [name, file] of Object.entries(typeof info.bin === "object" ? info.bin : {}))
    {
        await chmod(path.join(target, file), 0o755);
        await rm(path.join(bins, name), { force: true });
        await symlink(path.join("..", info.name, file), path.join(bins, name));
    }
    copied++;
}
console.log(`${copied} local papit packages copied into node_modules`);
if (unbuilt.length) console.log(`not built, skipped: ${unbuilt.join(", ")}`);

// our own workspace packages, linked like npm does
for await (const file of glob("packages/**/package.json", { cwd: root, exclude: name => /(^|\/)(node_modules|lib|asset|views|\.temp)$/.test(name) }))
{
    const { name } = JSON.parse(await readFile(path.join(root, file), "utf8"));
    const link = path.join(modules, name);
    await mkdir(path.dirname(link), { recursive: true });
    await rm(link, { recursive: true, force: true });
    await symlink(path.relative(path.dirname(link), path.join(root, path.dirname(file))), link);
}

// third-party packages, only when one is missing
const missing = [];
for (const name of Object.keys(thirdParty)) if (!await exists(path.join(modules, name))) missing.push(name);
if (missing.length)
{
    const temp = await mkdtemp(path.join(tmpdir(), "papit-local-"));
    await writeFile(path.join(temp, "package.json"), JSON.stringify({ private: true, dependencies: thirdParty }));
    execFileSync("npm", ["install", "--no-audit", "--no-fund", "--loglevel=error"], { cwd: temp, stdio: "inherit" });
    await cp(path.join(temp, "node_modules"), modules, { recursive: true, verbatimSymlinks: true });
    await rm(temp, { recursive: true, force: true });
    console.log(`installed from npm: ${missing.join(", ")}`);
}
