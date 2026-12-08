import { Router } from 'express';
import * as shareController from '../controllers/share.controller.js';

const router = Router();

router.get('/movies/:slug', shareController.showMovieShare);

export default router;
