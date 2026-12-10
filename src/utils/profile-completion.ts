/**
 * Profile completion calculation based on the 5 editable profile fields.
 * Email is excluded because it is already captured during registration.
 */

export interface ProfileCompletionInput {
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
}

export interface ProfileCompletionChecks {
  firstName: boolean;
  lastName: boolean;
  phone: boolean;
  address: boolean;
  city: boolean;
}

export interface ProfileCompletionResult {
  checks: ProfileCompletionChecks;
  completed: number;
  total: number;
  percentage: number;
  isComplete: boolean;
}

/**
 * Evaluates profile completeness across the 5 editable profile fields
 * (first name, last name, phone, street address, and city/region).
 */
export function calculateProfileCompletion(
  input: ProfileCompletionInput,
): ProfileCompletionResult {
  const checks: ProfileCompletionChecks = {
    firstName: (input.firstName?.trim().length ?? 0) > 0,
    lastName: (input.lastName?.trim().length ?? 0) > 0,
    phone: (input.phone?.trim().length ?? 0) >= 7,
    address: (input.address?.trim().length ?? 0) >= 3,
    city: (input.city?.trim().length ?? 0) >= 2,
  };

  const values = Object.values(checks);
  const completed = values.filter(Boolean).length;
  const total = values.length;
  const percentage = Math.round((completed / total) * 100);

  return {
    checks,
    completed,
    total,
    percentage,
    isComplete: completed === total,
  };
}
