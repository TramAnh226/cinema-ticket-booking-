export function genreError(error) {
  if (error.code === 'RESOURCE_IN_USE')
    return 'Có phim đang sử dụng thể loại này. Hãy cập nhật các phim liên quan trước khi xóa.';
  if (error.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  if (error.status === 403) return 'Bạn không có quyền quản lý thể loại.';
  if (error.status === 404)
    return 'Thể loại này không còn tồn tại. Vui lòng kiểm tra lại danh sách.';
  if (error.status === 429) return 'Có quá nhiều yêu cầu. Vui lòng thử lại sau.';
  if (error.status === 400 || error.status === 422)
    return 'Vui lòng kiểm tra lại thông tin thể loại.';
  return 'Không thể kết nối hoặc xử lý yêu cầu. Vui lòng thử lại.';
}
