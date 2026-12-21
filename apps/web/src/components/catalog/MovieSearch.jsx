import { useEffect, useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { movieSuggestQuerySchema } from '@cinema/shared';
import { Search } from 'lucide-react';
import { MoviePoster } from '@/components/MoviePoster';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { movieSuggestOptions } from '@/lib/catalogApi';
import { movieStatusLabels, parseMovieKeyword } from '@/lib/movieFilters';
import { cn } from '@/lib/utils';

export function MovieSearch({ initialValue, resetCount = 0, filters = {}, onSearch, onSelectMovie, label = 'Bạn muốn xem phim gì?' }) {
  const id = useId();
  const listId = `${id}-options`;
  const errorId = `${id}-error`;
  const [previous, setPrevious] = useState({ initialValue, resetCount });
  const [value, setValue] = useState(initialValue ?? '');
  const [error, setError] = useState(() => parseMovieKeyword(initialValue).error);
  const [isOpen, setIsOpen] = useState(false);
  const [active, setActive] = useState(-1);

  if (previous.initialValue !== initialValue || previous.resetCount !== resetCount) {
    setPrevious({ initialValue, resetCount });
    setValue(initialValue ?? '');
    setError(parseMovieKeyword(initialValue).error);
    setIsOpen(false);
    setActive(-1);
  }

  const term = value.trim();
  const debounced = useDebouncedValue(term);
  const expanded = isOpen && movieSuggestQuerySchema.shape.q.safeParse(term).success;
  const query = useQuery({
    ...movieSuggestOptions({ ...filters, q: debounced, limit: 8 }),
    enabled: expanded && debounced === term,
  });
  const options = expanded && debounced === term ? (query.data?.data ?? []) : [];
  const activeIndex = active >= 0 && active < options.length ? active : -1;

  useEffect(() => {
    if (expanded && activeIndex !== -1) {
      document.getElementById(`${id}-option-${activeIndex}`)?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [expanded, activeIndex, id]);

  function selectMovie(movie) {
    if (!onSelectMovie || !movie.slug) {
      submitSearch(movie.title);
      return;
    }
    setValue(movie.title);
    setIsOpen(false);
    setActive(-1);
    onSelectMovie(movie);
  }

  function submitSearch(nextValue) {
    const parsed = parseMovieKeyword(nextValue || undefined);
    setIsOpen(false);
    setActive(-1);
    setError(parsed.error);
    if (parsed.error) return;

    setValue(parsed.value);
    onSearch(parsed.value);
  }

  function handleKeyDown(event) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      setIsOpen(false);
      setActive(-1);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setIsOpen(true);
      if (options.length) {
        setActive((index) => event.key === 'ArrowDown'
          ? (index + 1) % options.length
          : (index <= 0 ? options.length - 1 : index - 1));
      }
    } else if (event.key === 'Enter' && expanded && activeIndex !== -1) {
      event.preventDefault();
      selectMovie(options[activeIndex]);
    }
  }

  return (
    <form role="search" className="min-w-0 space-y-2" onSubmit={(event) => {
      event.preventDefault();
      submitSearch(value);
    }}>
      <Label htmlFor={id} className="text-sm font-medium">{label}</Label>
      <div className="relative flex items-start gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-3 left-3 size-5 text-muted-foreground" aria-hidden="true" />
          <Input
            id={id} type="text" role="combobox" autoComplete="off"
            aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? listId : undefined}
            aria-activedescendant={expanded && activeIndex !== -1 ? `${id}-option-${activeIndex}` : undefined}
            aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined}
            placeholder="Tên phim…" className="h-12 bg-background pl-10 dark:bg-background!"
            value={value} onFocus={() => setIsOpen(true)} onBlur={() => { setIsOpen(false); setActive(-1); }}
            onChange={(event) => { setValue(event.target.value); setError(undefined); setActive(-1); setIsOpen(true); }}
            onKeyDown={handleKeyDown}
          />
        </div>
        {expanded && (
          <div className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-lg">
            <ul id={listId} role="listbox" aria-label="Phim gợi ý" className="max-h-72 overflow-auto p-1">
              {options.map((movie, index) => (
                <li key={movie.id} id={`${id}-option-${index}`} role="option" aria-selected={index === activeIndex}
                  className={cn('flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm hover:bg-accent', index === activeIndex && 'bg-accent text-accent-foreground outline-2 outline-offset-[-2px] outline-ring')}
                  onMouseDown={(event) => event.preventDefault()} onClick={() => selectMovie(movie)}>
                  <div aria-hidden="true" className="w-10 shrink-0 overflow-hidden rounded"><MoviePoster title={movie.title} posterUrl={movie.posterUrl} className="rounded [&_span]:hidden [&_svg]:size-4 !p-0" /></div>
                  <div className="min-w-0"><span className="block font-medium break-words">{movie.title}</span>
                  <span className="text-sm text-muted-foreground">{movieStatusLabels[movie.status]}</span></div>
                </li>
              ))}
            </ul>
            {!options.length && (
              <p role="status" className="px-3 pb-3 pt-1 text-sm text-muted-foreground">
                {debounced !== term || query.isPending || query.isFetching ? 'Đang tìm gợi ý…' : query.isError ? 'Không tải được gợi ý. Bạn vẫn có thể tìm kiếm.' : 'Không có phim phù hợp.'}
              </p>
            )}
          </div>
        )}
        <Button type="submit" size="lg" className="px-4 sm:px-6">Tìm phim</Button>
      </div>
      {error && <p id={errorId} role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
  );
}
