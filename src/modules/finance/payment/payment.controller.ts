import { Request, Response, NextFunction } from 'express';
import { PaymentService } from './payment.service.js';

export class PaymentController {
  public static async createPayment(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await PaymentService.createPayment(
        req.body,
        req.user ? { id: req.user.id, role: req.user.role } : null,
      );

      res.status(201).json({
        success: true,
        message: 'Lập phiếu thu tiền thành công (BM5)',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getPayments(req: Request, res: Response, next: NextFunction) {
    try {
      // If dealer role, only allow querying their own payments
      let dealerId = req.query.dealerId as string | undefined;
      if (req.user?.role === 'DEALER') {
        if (!req.user.dealerId) {
          res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Tài khoản chưa liên kết đại lý' });
          return;
        }
        dealerId = req.user.dealerId;
      }

      const result = await PaymentService.getPayments({
        dealerId,
        startDate: req.query.startDate as string,
        endDate: req.query.endDate as string,
        page: req.query.page ? parseInt(String(req.query.page), 10) : undefined,
        limit: req.query.limit ? parseInt(String(req.query.limit), 10) : undefined,
      });

      res.json({
        success: true,
        data: result.items,
        pagination: result.pagination,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getPaymentById(req: Request, res: Response, next: NextFunction) {
    try {
      const payment = await PaymentService.getPaymentById(req.params.id);

      // If dealer, ensure it belongs to them
      if (req.user?.role === 'DEALER' && payment.dealerId !== req.user.dealerId) {
        res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          message: 'Không có quyền truy cập phiếu thu của đại lý khác',
        });
        return;
      }

      res.json({
        success: true,
        data: payment,
      });
    } catch (error) {
      next(error);
    }
  }
}

