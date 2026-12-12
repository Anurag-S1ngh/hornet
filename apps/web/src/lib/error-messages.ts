export function deleteErrorMessage(error: { message: string }, resource: string) {
  if (/foreign key|restrict|23503|referenced by an experiment/i.test(error.message)) {
    return `This ${resource} is referenced by an experiment and can’t be deleted. Keep it to preserve run reproducibility.`;
  }

  return error.message;
}
