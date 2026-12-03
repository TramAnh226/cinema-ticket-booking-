import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';

// Quan trọng với Zod 4: phải gọi extendZodWithOpenApi(z) TRƯỚC khi import bất kỳ schema nào từ @cinema/shared.
extendZodWithOpenApi(z);
