# @cinema/web

Front-end SPA của hệ thống đặt vé xem phim (React 19 + Vite + React Router 8 Data Router + TanStack Query 5 + Tailwind CSS 4).

## Chức năng
* Giao diện khách hàng mobile-first (360 / 768 / 1280px).
* Lưu JWT Access Token chỉ trong bộ nhớ RAM (`AuthContext`).
* Luồng đặt vé theo mẫu Flux (`BookingContext` + `useReducer`).
* Code-splitting theo route bằng `React.lazy()`.

## Chạy & Kiểm thử
```bash
npm run dev --workspace=@cinema/web
npm run test --workspace=@cinema/web
npm run build --workspace=@cinema/web
```
