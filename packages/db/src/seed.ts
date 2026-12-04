import { loadContent } from "@academic-benchmark/content";
import { connect, seed } from "./index.ts";

const sql = connect();
try {
  const { inserted } = await seed(sql, loadContent());
  console.log(inserted.length ? `published: ${inserted.join(", ")}` : "content already up to date");
} finally {
  await sql.end();
}
