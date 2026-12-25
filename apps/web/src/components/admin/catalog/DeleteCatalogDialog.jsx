import { useEffect, useRef } from 'react';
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
import { genreError, movieError, useCatalogMutation } from '@/lib/adminCatalogApi';
import { useGenreAction } from './useGenreAction';

export default function DeleteCatalogDialog(props) {
  return props.resource === 'genres' ? <DeleteGenre {...props} /> : <DeleteMovie {...props} />;
}

function DeleteGenre(props) {
  const remove = useGenreAction(({ ok }) => {
    if (ok) {
      toast.success('Đã xóa thể loại');
      props.onClose();
    }
  });
  return (
    <DeleteConfirmation
      {...props}
      remove={remove}
      confirmDelete={() => remove.send('DELETE', { id: props.item.id })}
    />
  );
}

function DeleteMovie(props) {
  const remove = useCatalogMutation('movies');
  function confirmDelete() {
    remove.mutate(
      { method: 'DELETE', id: props.item.id },
      {
        onSuccess: () => {
          toast.success('Đã xóa phim');
          props.onClose();
        },
      },
    );
  }
  return <DeleteConfirmation {...props} remove={remove} confirmDelete={confirmDelete} />;
}

function DeleteConfirmation({ resource, item, onClose, onCloseAutoFocus, remove, confirmDelete }) {
  const label = resource === 'movies' ? 'phim' : 'thể loại';
  const cancelRef = useRef(null);
  useEffect(() => {
    if (remove.error) cancelRef.current?.focus();
  }, [remove.error]);

  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !remove.isPending) onClose();
      }}
    >
      <AlertDialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        className="border border-border/50 shadow-xl"
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="text-xl font-semibold">Xóa {label}?</AlertDialogTitle>
          <AlertDialogDescription className="[overflow-wrap:anywhere]">
            Bạn sắp xóa {label} “{item.title ?? item.name}”. Thao tác này không thể hoàn tác.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {remove.error && (
          <p role="alert" className="text-sm text-destructive">
            {resource === 'movies' ? movieError(remove.error) : genreError(remove.error)}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancelRef} disabled={remove.isPending}>
            Hủy
          </AlertDialogCancel>
          <Button variant="destructive" disabled={remove.isPending} onClick={confirmDelete}>
            {remove.isPending ? 'Đang xóa…' : `Xóa ${label}`}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
