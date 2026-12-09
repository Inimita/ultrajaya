import { createClient } from "@/lib/supabase/sever";

export default async function TestSupabasePage() {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("products")
    .select("*")
    .limit(10);

  if (error) {
    return (
      <main>
        <h1>Supabase Error</h1>
        <p>{error.message}</p>
      </main>
    );
  }

  return (
    <main>
      <h1>Data dari Supabase</h1>
      <pre>{JSON.stringify(data, null, 2)}</pre>
    </main>
  );
}