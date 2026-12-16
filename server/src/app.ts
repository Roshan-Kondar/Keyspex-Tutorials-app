import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { getEnv } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { adminRouter } from './modules/auth/admin.routes.js';
import { authRouter, ownerRouter } from './modules/auth/auth.routes.js';
import { analyticsRouter } from './modules/analytics/analytics.routes.js';
import { branchRouter } from './modules/branches/branch.routes.js';
import { classRouter } from './modules/classes/class.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { feeRouter, studentFeeNestedRouter } from './modules/fees/fee.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { notificationRouter } from './modules/notifications/notification.routes.js';
import { paymentRouter } from './modules/payments/payment.routes.js';
import {
  parentPortalRouter,
  portalRouter,
  studentPortalRouter
} from './modules/portal/portal.routes.js';
import { studentRouter } from './modules/students/student.routes.js';
import { subjectRouter } from './modules/subjects/subject.routes.js';
import { teacherPortalRouter } from './modules/teacher-portal/teacher-portal.routes.js';
import { teacherRouter } from './modules/teachers/teacher.routes.js';
import { timetableRouter } from './modules/timetable/timetable.routes.js';
import { userManagementRouter } from './modules/users/user-management.routes.js';

function isLocalDevOrigin(origin: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/i.test(
    origin
  );
}

export function createApp() {
  const env = getEnv();
  const app = express();

  const allowedOrigins = env.CORS_ALLOWED_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (
          !origin ||
          allowedOrigins.includes(origin) ||
          (env.NODE_ENV === 'development' && isLocalDevOrigin(origin))
        ) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not allowed by CORS'));
      },
      credentials: true
    })
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  app.use('/api/v1/health', healthRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/admin', adminRouter);
  app.use('/api/v1/owner/users', userManagementRouter);
  app.use('/api/v1/owner', ownerRouter);
  app.use('/api/v1/branches', branchRouter);
  app.use('/api/v1/dashboard', dashboardRouter);
  app.use('/api/v1/students', studentFeeNestedRouter);
  app.use('/api/v1/students', studentRouter);
  app.use('/api/v1/portal', portalRouter);
  app.use('/api/v1/student', studentPortalRouter);
  app.use('/api/v1/parent', parentPortalRouter);
  app.use('/api/v1/subjects', subjectRouter);
  app.use('/api/v1/classes', classRouter);
  app.use('/api/v1/teacher', teacherPortalRouter);
  app.use('/api/v1/teachers', teacherRouter);
  app.use('/api/v1/timetable', timetableRouter);
  app.use('/api/v1/fees', feeRouter);
  app.use('/api/v1/payments', paymentRouter);
  app.use('/api/v1/analytics', analyticsRouter);
  app.use('/api/v1/notifications', notificationRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
