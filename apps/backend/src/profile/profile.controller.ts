import {
  Body,
  Controller,
  Get,
  Header,
  Post,
  Put,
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
}
