import { ArrowLeft, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, FieldLabel, FieldError } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

const fields = [
  {
    name: 'fullName',
    label: 'Họ và tên',
    type: 'text',
    autoComplete: 'name',
    placeholder: 'Nhập họ và tên',
  },
  {
    name: 'email',
    label: 'Email nhận vé',
    type: 'email',
    autoComplete: 'email',
    placeholder: 'Ví dụ: an@example.com',
  },
  {
    name: 'phone',
    label: 'Số điện thoại',
    type: 'tel',
    autoComplete: 'tel',
    placeholder: 'Ví dụ: 0901234567',
  },
];

function ContactDetails({ contact }) {
  return (
    <dl className="space-y-4">
      {fields.map(({ name, label }) => (
        <div key={name} className="grid gap-1 sm:grid-cols-[9rem_minmax(0,1fr)]">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-semibold wrap-anywhere">{contact[name]}</dd>
        </div>
      ))}
    </dl>
  );
}

export function CheckoutContact({
  customer,
  title,
  formId,
  form,
  pending,
  onSubmit,
  onBack,
  onDraft,
}) {
  const {
    register,
    formState: { errors },
  } = form;
  return (
    <Card className="gap-5 p-5 sm:p-7">
      <div>
        <h2 className="text-xl font-bold tracking-tight sm:text-2xl">{title}</h2>
        <p className="mt-2 text-muted-foreground">
          {customer
            ? 'Kiểm tra thông tin người nhận vé và đơn vé trước khi thanh toán.'
            : 'Bạn có thể đặt vé mà không cần đăng ký tài khoản.'}
        </p>
      </div>
      {customer ? (
        <div className="space-y-5 rounded-xl border p-4 sm:p-5">
          <div className="flex items-center gap-2 border-b pb-4 font-semibold">
            <UserRound aria-hidden="true" className="size-5 text-brand" /> Thành viên CineVN
          </div>
          <ContactDetails contact={customer} />
        </div>
      ) : (
        <form id={formId} noValidate onSubmit={onSubmit} className="space-y-5">
          {fields.map(({ name, label, ...props }) => {
            const id = formId + '-' + name;
            const error = errors[name];
            return (
              <Field key={name} data-invalid={!!error}>
                <FieldLabel htmlFor={id}>
                  {label}
                  <span aria-hidden="true" className="text-brand">
                    *
                  </span>
                </FieldLabel>
                <Input
                  {...props}
                  {...register(name, { onChange: () => onDraft?.(form.getValues()) })}
                  id={id}
                  readOnly={pending}
                  onKeyDown={(event) => {
                    // Enter inside a contact field must not trigger payment.
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing)
                      event.preventDefault();
                  }}
                  required
                  className="h-11 text-base"
                  aria-invalid={!!error}
                  aria-describedby={error ? id + '-error' : undefined}
                />
                {error && <FieldError id={id + '-error'}>{error.message}</FieldError>}
              </Field>
            );
          })}
        </form>
      )}
      <p className="text-muted-foreground">
        Vé điện tử sẽ được gửi đến email trên sau khi thanh toán thành công.
      </p>
      <Button
        type="button"
        variant="ghost"
        className="self-start"
        disabled={pending}
        onClick={onBack}
      >
        <ArrowLeft aria-hidden="true" /> Quay lại chọn bắp nước
      </Button>
    </Card>
  );
}
