import { Router } from 'express';
import { signAuthToken } from '../middleware/security.js';

const router = Router();

router.post('/login', (req, res) => {
  const { name, email, role, shift, staffId } = req.body || {};
  const cleanName = (name || 'John Carter').trim();
  const cleanRole = role || 'Front Desk Manager';
  const cleanStaffId = (staffId || 'FD-MANAGER').trim();
  const emailSlug = cleanName.toLowerCase().replace(/\s+/g, '.');

  const user = {
    name: cleanName,
    role: cleanRole,
    shift: shift || 'Morning A',
    staffId: cleanStaffId,
    email: (email || `${emailSlug}@deltadream.in`).trim(),
    phone: '+91 98450 00112',
  };

  const token = signAuthToken({
    sub: cleanStaffId,
    name: cleanName,
    role: cleanRole,
  });

  res.json({
    authenticated: true,
    token,
    user,
  });
});

export default router;
