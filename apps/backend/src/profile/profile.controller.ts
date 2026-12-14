import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SessionGuard } from '../auth/session.guard';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { ProfileService } from './profile.service';

@Controller('api')
@UseGuards(SessionGuard)
export class ProfileController {
  constructor(private readonly profiles: ProfileService) {}

  @Get('profile')
  @Header('Cache-Control', 'private, no-store')
  get(@Req() request: AuthenticatedRequest) {
    return this.profiles.get(request.userId);
  }

  /**
   * Delete the signed-in user's account and every row that belongs to
   * it (all user relations cascade in the schema). Refused while the
   * wallet still holds money, so nobody loses a balance by accident.
   */
  @Delete('profile')
  @Header('Cache-Control', 'private, no-store')
  deleteAccount(@Req() request: AuthenticatedRequest) {
    return this.profiles.deleteAccount(request.userId);
  }

  @Post('onboarding')
  @Header('Cache-Control', 'private, no-store')
  onboard(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.profiles.save(request.userId, body, true);
  }

  @Post('onboarding/step')
  @Header('Cache-Control', 'private, no-store')
  saveOnboardingStep(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    return this.profiles.saveOnboardingStep(request.userId, body);
  }

  @Get('onboarding/step')
  @Header('Cache-Control', 'private, no-store')
  getOnboardingStep(@Req() request: AuthenticatedRequest) {
    return this.profiles.getOnboardingStep(request.userId);
  }

  @Put('profile/preferences')
  @Header('Cache-Control', 'private, no-store')
  savePreferences(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.profiles.savePreferences(request.userId, body);
  }

  @Put('profile')
  @Header('Cache-Control', 'private, no-store')
  update(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.profiles.save(request.userId, body, false);
  }

  // Standalone goal create (missing-functionality audit, 4 Dec
  // 2026): POST /api/goals — a goal no longer needs a whole profile
  // save to exist.
  @Post('goals')
  @Header('Cache-Control', 'private, no-store')
  createGoal(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.profiles.createGoal(request.userId, body);
  }

  // One goal with its saved total and recorded milestone events.
  @Get('goals/:id')
  @Header('Cache-Control', 'private, no-store')
  getGoal(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.profiles.getGoal(request.userId, id);
  }

  // Monthly plan persistence (missing-functionality audit, 4 Dec
  // 2026): GET/PUT /api/planning/plan?month=YYYY-MM — the planning
  // hub's allocations, stored per month instead of useState-only.
  @Get('planning/plan')
  @Header('Cache-Control', 'private, no-store')
  getPlan(
    @Req() request: AuthenticatedRequest,
    @Query('month') month?: string,
  ) {
    return this.profiles.getPlan(request.userId, month);
  }

  @Put('planning/plan')
  @Header('Cache-Control', 'private, no-store')
  savePlan(
    @Req() request: AuthenticatedRequest,
    @Query('month') month: string | undefined,
    @Body() body: unknown,
  ) {
    return this.profiles.savePlan(request.userId, month, body);
  }
}
