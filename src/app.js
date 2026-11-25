import express from 'express';
import cors from 'cors';
import apiV1Routes from './routes/index.js';
import { notFoundHandler, globalErrorHandler } from './middlewares/errorHandler.js';

const app = express();

app.use(
  cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  })
);
app.use(express.json());

// Konvensi Base URL: /api/v1
app.use('/api/v1', apiV1Routes);

// Error Handling
app.use(notFoundHandler);
app.use(globalErrorHandler);

export default app;