import {branchLibraryHandler} from "../_shared/branch-library/index.ts";

Deno.serve(branchLibraryHandler(true));
