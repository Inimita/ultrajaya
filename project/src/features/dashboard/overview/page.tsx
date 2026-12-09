
import styles from "@/components/foundation.module.css";

export function DashboardPage() {
  return (
    <section className={styles.dashboard}>
      <h1 className={styles.pageTitle}>
        Dashboard Operasional
      </h1>

      <p>
        Akun Anda belum memiliki izin untuk membuka dashboard
        siklus. Silakan hubungi administrator untuk memeriksa
        assignment dan izin akses siklus pada akun Anda.
      </p>
    </section>
  );
}