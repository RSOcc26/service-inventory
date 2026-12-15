import { sendProblem as problem } from './problem.js';

// Version 1 API routes; every route requires the gateway's tenant context
export const v1 = async (app, { verifyToken }) => {
  app.addHook('onRequest', async (req, reply) => {
    try {
      req.claims = await verifyToken(req.headers.authorization?.replace(/^Bearer /, ''));
    } catch {
      return problem(reply, 401, 'Unauthorized');
    }
  });

  app.setErrorHandler((err, req, reply) => {
    if (err.validation) return problem(reply, 400, 'Bad Request', err.message);
    if (err.statusCode >= 400 && err.statusCode < 500) return problem(reply, err.statusCode, 'Bad Request', err.message);
    req.log.error({ err }, 'unhandled error');
    return problem(reply, 500, 'Internal Server Error');
  });
};
