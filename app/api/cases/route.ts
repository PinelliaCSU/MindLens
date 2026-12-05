import learning from '../../../lib/cases/learning.json';
import graduation from '../../../lib/cases/graduation.json';

export function GET() {
  return Response.json({cases:[graduation,learning]}, {headers:{'Cache-Control':'public, max-age=300'}});
}
