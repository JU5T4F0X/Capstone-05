import { redirect } from 'next/navigation';

export default function AdminPromosiPage() {
  redirect('/admin/dashboard?tab=promosi');
}
