import { ArrowLeft, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ContactDetails } from './CheckoutContact';

export function CheckoutReview({ contact, isGuest, combos, pending, onEdit }) {
  return (
    <Card className="gap-5 p-5 sm:p-7">
      <div>
        <h2 className="text-xl font-bold tracking-tight sm:text-2xl">Kiểm tra đơn vé</h2>
        <p className="mt-2 text-muted-foreground">
          Vui lòng kiểm tra suất chiếu, ghế và thông tin nhận vé trước khi thanh toán.
        </p>
      </div>
      <section className="space-y-4 rounded-xl border p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold">Người nhận vé</h3>
          {isGuest && (
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              aria-label="Sửa thông tin người nhận vé"
              onClick={() => onEdit('checkout')}
            >
              <Pencil aria-hidden="true" /> Sửa
            </Button>
          )}
        </div>
        <ContactDetails contact={contact} />
      </section>
      <section className="space-y-2 rounded-xl border p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold">Bắp nước</h3>
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            aria-label="Sửa bắp nước"
            onClick={() => onEdit('combos')}
          >
            <Pencil aria-hidden="true" /> Sửa
          </Button>
        </div>
        {combos.length ? (
          <ul className="space-y-2">
            {combos.map((item) => (
              <li key={item.id} className="wrap-anywhere">
                {item.name} × {item.quantity}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">Không chọn bắp nước</p>
        )}
      </section>
      <Button
        type="button"
        variant="ghost"
        className="self-start"
        disabled={pending}
        onClick={() => onEdit('checkout')}
      >
        <ArrowLeft aria-hidden="true" /> Quay lại thông tin
      </Button>
    </Card>
  );
}
