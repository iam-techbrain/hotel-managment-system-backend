import { Router } from 'express';
import { signAuthToken } from '../middleware/security.js';
import { authenticateUser } from '../models/staffModel.js';

const router = Router();

router.post('/login', async (req, res) => {
  try {
    const { email, staffId, accountType, password } = req.body || {};
    const result = await authenticateUser({
      email,
      staffId,
      accountType,
      password,
    });

    if (!result.ok || !result.user) {
      return res.status(401).json({
        authenticated: false,
        error: result.error || 'Invalid credentials',
      });
    }

    const dbUser = result.user;
    const roleLower = String(dbUser.role || '').trim().toLowerCase();
    if (roleLower === 'housekeeping' || roleLower === 'maintenance') {
      return res.status(403).json({
        authenticated: false,
        error: 'Login is disabled for Housekeeping and Maintenance staff.',
      });
    }
    const user = {
      name: dbUser.name,
      role: dbUser.role,
      accountType: dbUser.accountType,
      shift: dbUser.shift,
      staffId: dbUser.id,
      email: dbUser.email,
      phone: dbUser.phone,
    };

    const token = signAuthToken({
      sub: dbUser.id,
      name: dbUser.name,
      role: dbUser.role,
      accountType: dbUser.accountType,
    });

    res.json({
      authenticated: true,
      token,
      user,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
