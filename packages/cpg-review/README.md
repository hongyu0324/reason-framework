# CPG Review Tool

[繁體中文使用手冊](./USER-GUIDE.zh-TW.md)

The CPG (Clinical Practice Guidelines) Review tool renders a flow diagram dynamically based on FHIR plan definitions. Each plan action is displayed as a node in the diagram. Where a resource is nested as action.definitionCanonical, the resolved resource is represented as:

- Child action nodes, where the resolved resource is a plan definition; OR
- A child Activity Definition node

Additionally, the tool supports running the planDefinition/$apply operation which renders the server response as a request group resource (note that request orchestration is not yet supported). In order to render the results of $apply, a CPG engine endpoint must be provided and running.

Refer to [Clinical Practice Guidelines IG](https://hl7.org/fhir/uv/cpg/STU2/index.html) for documentation on representing Clinical Practice Guidelines as FHIR Plan Definitions.

## Local Development

### Install

Run `npm install` in the root of this monorepo

### Build

Run `npm run build` in the root of this monorepo

### Format

Run `npm run fmt` in the root of this monorepo

### Running

Then from `packages/cpg-review`, run the development server:

```
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in browser.

Uploaded packages are saved in the browser's IndexedDB and restored on reload.
Browser storage limits and privacy settings still apply; if saving fails, the
package remains available only until the page is closed or reloaded.

## Docker

Build the review tool image from the repository root:

```
./bin/docker-build-cpg-review
```

Run the container:

```
./bin/docker-run-cpg-review
```

Open [http://localhost:3000](http://localhost:3000) in browser. To use a
different host port, set `HOST_PORT`, for example:

```
HOST_PORT=3001 ./bin/docker-run-cpg-review
```

The Dockerfile lives at `packages/cpg-review/Dockerfile` and expects the
repository root as its build context so it can install dependencies from the
workspace lockfile.

## Running with HAPI clinical reasoning module

docker pull hapiproject/hapi:latest
docker run -p 8080:8080 -e hapi.fhir.cr.enabled=true hapiproject/hapi:latest
