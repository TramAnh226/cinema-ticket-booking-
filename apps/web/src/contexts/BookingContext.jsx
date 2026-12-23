import { useHoldTransfer } from './useHoldTransfer';
import { createContext, useContext, useReducer } from 'react';
import { bookingReducer, initialBookingState } from './bookingReducer';

const BookingContext = createContext(null);

export function BookingProvider({ children }) {
  const [state, dispatch] = useReducer(bookingReducer, initialBookingState);
  const { trackGuestHold, ...transfer } = useHoldTransfer(state, dispatch);
  return (
    <BookingContext.Provider
      value={{
        state: { ...state, holdTransfer: transfer.status },
        dispatch,
        transfer,
        trackGuestHold,
      }}
    >
      {children}
    </BookingContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useBooking() {
  const ctx = useContext(BookingContext);
  if (!ctx) throw new Error('useBooking must be used within BookingProvider');
  return ctx;
}
