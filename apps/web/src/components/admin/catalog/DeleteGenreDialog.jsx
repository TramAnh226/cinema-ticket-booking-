import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog';
import { genreError, useGenreMutation } from '@/lib/adminCatalogApi';

export default function DeleteGenreDialog({ genre, onClose }) {
  const remove = useGenreMutation();
  function confirmDelete() {
    remove.mutate(
      { method: 'DELETE', id: genre.id },
      {
        onSuccess: () => {
          toast.success('Đã xóa thể loại');
          onClose();
        },
      },
    );
  }

  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !remove.isPending) onClose();
      }}
    >
      <AlertDialogContent className="border border-border/50 shadow-xl">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-xl font-semibold">Xóa thể loại?</AlertDialogTitle>
          <AlertDialogDescription className="break-words">
            Bạn sắp xóa thể loại “{genre.name}”. Thao tác này không thể hoàn tác.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {remove.error && (
          <p role="alert" className="text-sm text-destructive">
            {genreError(remove.error)}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>Hủy</AlertDialogCancel>
          <Button variant="destructive" disabled={remove.isPending} onClick={confirmDelete}>
            {remove.isPending ? 'Đang xóa…' : 'Xóa thể loại'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
