import type { Request, Response } from 'express';
import {
  createOperator,
  createOperatorSchema,
  deleteOrDeactivateOperator,
  getOperatorDetails,
  listOperators,
  updateOperator,
  updateOperatorSchema,
  type OperatorFilter,
} from './admin-operator.service.js';

export async function getAdminOperators(
  req: Request,
  res: Response
): Promise<void> {
  const filter: OperatorFilter = {};
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    filter.search = req.query.search.trim();
  }
  if (req.query.isActive === 'true') {
    filter.isActive = true;
  } else if (req.query.isActive === 'false') {
    filter.isActive = false;
  }

  const data = await listOperators(filter);
  res.json({ success: true, data });
}

export async function getAdminOperator(
  req: Request,
  res: Response
): Promise<void> {
  const data = await getOperatorDetails(String(req.params.id ?? ''));
  res.json({ success: true, data });
}

export async function postAdminOperator(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = createOperatorSchema.parse(req.body);
  const data = await createOperator(parsed);
  res.status(201).json({ success: true, data });
}

export async function patchAdminOperator(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = updateOperatorSchema.parse(req.body);
  const data = await updateOperator(String(req.params.id ?? ''), parsed);
  res.json({ success: true, data });
}

export async function deleteAdminOperator(
  req: Request,
  res: Response
): Promise<void> {
  const result = await deleteOrDeactivateOperator(String(req.params.id ?? ''));
  res.json({
    success: true,
    action: result.action,
    message: result.message,
    data: result.data,
  });
}
